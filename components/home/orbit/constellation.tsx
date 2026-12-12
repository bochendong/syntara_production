import { useEffect, useRef } from 'react';
import { createPearl } from './pearl';
import s from './orbit.module.css';

const turn = Math.PI * 2;
const rings = [
  { radius: 269, angles: [0, 1, 2, 3.14, 4.14, 5.14] },
  { radius: 173, angles: [0.38, 2.36, 3.52, 5.5] },
];

// The orbit plane and the keyboard-accessible course buttons share a 600 × 500 space.
function position(r: number, angle: number) {
  const x = r * Math.cos(angle);
  const y = r * 0.68 * Math.sin(angle);
  return [300 + x * 0.96 + y * 0.28, 250 + y * 0.96 - x * 0.28];
}
export const stations = rings.flatMap(({ radius, angles }) =>
  angles.map((a) => position(radius, a)),
);

function drawDust(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 780, 650);
  ctx.translate(90, 75);
  let seed = 2703;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9400; i++) {
    const angle = rand() * turn;
    const radius = [173, 269, 325, 112][i % 4] + (rand() - 0.5) * (6 + rand() ** 3 * 98);
    const [x, y] = position(radius, angle);
    ctx.globalAlpha = (0.05 + 0.74 * rand() ** 3) * (i % 4 === 2 ? 0.42 : 1);
    ctx.fillStyle = rand() > 0.43 ? '#a2c6ff' : '#ead9ff';
    const size = 0.45 + rand() ** 6 * 1.45;
    ctx.fillRect(x, y + (rand() - 0.5) * rand() ** 3 * 42, size, size);
  }
}

export function Constellation() {
  const dust = useRef<HTMLCanvasElement>(null);
  const center = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (dust.current) drawDust(dust.current);
    const canvas = center.current;
    if (!canvas) return;
    const pearl = createPearl(canvas);
    if (!pearl) return;
    let frame = 0,
      last = -100,
      visible = false;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    function render(now: number) {
      if (now - last > 40 || reduce.matches) {
        pearl?.draw(now / 800, 0, 0);
        last = now;
      }
      if (!reduce.matches && visible) frame = requestAnimationFrame(render);
    }
    function update() {
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(render);
    }
    const observer = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting;
      update();
    });
    observer.observe(canvas);
    reduce.addEventListener('change', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduce.removeEventListener('change', update);
      pearl.dispose();
    };
  }, []);
  return (
    <>
      <canvas aria-hidden className={s.dust} width={1560} height={1300} ref={dust} />
      <svg className={s.paths} viewBox="0 0 600 500" aria-hidden>
        <g transform="translate(300 250) rotate(-16.26) scale(1 .68)">
          {[102, 112, 167, 173, 269, 280, 325].map((r) => (
            <circle key={r} r={r} className={r === 269 || r === 173 ? s.track : undefined} />
          ))}
          {[112, 173, 269].map((r, i) => (
            <circle
              key={r}
              r={r}
              className={s.traveler}
              style={{ animationDuration: 18 + i * 9 + 's', animationDelay: -i * 13 + 's' }}
            />
          ))}
        </g>
        {stations.map(([x, y], i) => (
          <path key={i} className={s.signal} d={`M300 250 Q${x} 250 ${x} ${y}`} />
        ))}
      </svg>
      <div className={s.node} aria-hidden>
        <canvas width={320} height={320} ref={center} />
      </div>
    </>
  );
}
