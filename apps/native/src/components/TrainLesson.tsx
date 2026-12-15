import { useState, useRef, useContext, useEffect, type PointerEvent } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { PaperInk, InkRegion } from './PaperInk';
import { inkFrames } from '../data/paper-ink';
import { slopes, type Graph } from '../data/teaching';
import { MathText } from './LessonBlock';
import bridge from '../../../../artifacts/living-handout/viaduct.png?url';
import engine from '../../../../artifacts/living-handout/engine.png?url';
import './paper.css';

type Scene = NonNullable<Graph['motion']>;
const X = (t: number) => 34 + t * 78;
const Y = (s: number) => 168 - s * 7.75;
function Chart({ tick, g }: { tick: number; g: Graph }) {
  const t = tick / 100;
  const { tangent, secant } = slopes(g, 2, (tick - 200) / 100);
  const m = secant ?? tangent;
  const color = secant === null ? '#136654' : '#a44819';
  const a = X(2),
    b = Y(8),
    x = X(t),
    y = Y(2 * t * t);
  return (
    <div className="pm-proof">
      <svg
        viewBox="0 0 306 193"
        role="img"
        aria-label={'时间 ' + t + ' 秒，位置 ' + (2 * t * t).toFixed(2) + ' 米'}
      >
        <g stroke="#849bac" strokeWidth="1" fill="none">
          <path d="M34 9 V168 H303 M31 15 L34 9 L37 15 M297 165 L303 168 L297 171" />
          <path d={'M34 ' + b + 'H' + a + 'V168'} strokeDasharray="3 4" />
        </g>
        <g fontFamily="Georgia,serif" fontSize="16" fill="#244b68" textAnchor="middle">
          <text x="62" y="16" fontStyle="italic">
            s (m)
          </text>
          <text x="290" y="188" fontStyle="italic">
            t (s)
          </text>
          {[0, 1, 2, 3].map((i) => (
            <text key={i} x={X(i)} y="188">
              {i}
            </text>
          ))}
          {[8, 18].map((v) => (
            <text key={v} x="16" y={Y(v) + 5}>
              {v}
            </text>
          ))}
          <path d={'M34 168 Q151 168 268 ' + Y(18)} stroke="#215879" strokeWidth="2" fill="none" />
          <line
            x1={X(2 - 8 / m)}
            y1={Y(0)}
            x2={X(Math.min(3.3, 2 + 12 / m))}
            y2={Y(Math.min(20, 8 + 1.3 * m))}
            stroke={color}
            strokeWidth="1.65"
          />
          <line x1={a} y1={b} x2={x} y2={y} stroke={color} strokeWidth="3.5" />
          <circle cx={a} cy={b} r="4.3" fill={secant === null ? color : '#215879'} />
          <text x={a - 14} y={b - 9} fontStyle="italic">
            A
          </text>
          {secant !== null && (
            <>
              <circle cx={x} cy={y} r="4.3" fill={color} />
              {Math.abs(tick - 200) > 21 && (
                <text x={x + (t < 0.45 ? 12 : -12)} y={y - 12} fill={color} fontStyle="italic">
                  B
                </text>
              )}
            </>
          )}
        </g>
      </svg>
      <div className="pm-rate" style={{ color }}>
        <strong>{secant === null ? '点 A 处的切线斜率' : '割线 AB 的斜率'}</strong>
        <MathText
          text={
            secant === null ? "$s'(2)=\\lim_{t\\to 2}2(t+2)$" : '$\\frac{s(t)-s(2)}{t-2}=2(t+2)$'
          }
        />
        <b>= {m.toFixed(2)} m/s</b>
      </div>
    </div>
  );
}

export function TrainLesson({
  g,
  motion,
  anchor,
  quote,
}: {
  g: Graph;
  motion: Scene;
  anchor?: string;
  quote?: (s: string) => void;
}) {
  const { marks, mode } = useContext(PaperInk);
  const frames = inkFrames(marks, anchor || '');
  const [tick, set] = useState(200);
  const [playing, play] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const initiated = useRef(false);
  const clock = useRef(0);
  const second = { normal: 3200, slow: 5200, fast: 1800 }[motion.pace];
  const hold = motion.hold * 1000;
  const drag = useRef<{ x: number; tick: number; id: number } | null>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    const el = section.current!;
    let inView = false;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    function update() {
      const active = inView && !document.hidden;
      show(active);
      if (active && !initiated.current) {
        initiated.current = true;
        if (!media.matches && !mode) {
          set(0);
          play(true);
        }
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0].isIntersecting && entries[0].intersectionRatio >= 0.25;
        update();
      },
      { threshold: [0, 0.25] },
    );
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [mode]);
  useEffect(() => {
    if (!playing || !visible) return;
    let last = performance.now(),
      id = 0;
    function run(now: number) {
      clock.current += Math.max(0, Math.min(100, now - last));
      last = now;
      const t = clock.current / second;
      const time = t < 2 ? t : Math.max(2, t - hold / second);
      set(Math.min(300, Math.round(time * 100)));
      if (time >= 3) play(false);
      else id = requestAnimationFrame(run);
    }
    id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }, [playing, visible, second, hold]);
  function seek(n: number) {
    n = Math.max(0, Math.min(300, Math.round(n)));
    initiated.current = true;
    play(false);
    set(n);
    clock.current = (n / 100) * second + (n > 200 ? hold : 0);
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if ((mode && e.pointerType !== 'touch') || e.button !== 0 || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, tick };
    seek(tick);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const prev = drag.current;
    if (prev?.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const width =
      e.currentTarget.querySelector('svg')?.getBoundingClientRect().width ??
      e.currentTarget.getBoundingClientRect().width;
    const dx = (e.clientX - prev.x) / width;
    const value =
      e.currentTarget.dataset.track === 'rail'
        ? Math.sqrt(Math.max(0, prev.tick ** 2 + (90000 * dx) / 0.74))
        : prev.tick + (dx * 306) / 78;
    seek(Math.abs(value - 200) < 3 ? 200 : value);
  }
  const t = tick / 100;
  const action = playing ? '暂停' : tick === 300 ? '重播' : '播放';
  const rate = slopes(g, 2, (tick - 200) / 100);
  return (
    <div className="pm" ref={section}>
      <h2>
        {g.prompt.startsWith('补充示例') && <span>补充示例</span>}
        {g.section && <span>{g.section}</span>}从平均速度到瞬时速度 <em>Instantaneous Velocity</em>
      </h2>
      <div>
        火车从静止出发，
        <MathText text="$t$ 秒内驶过 $s(t)=2t^2$ 米。" />
        <button className="pm-anchor" onClick={() => seek(200)}>
          第 2 秒末
        </button>
        的速度是多少？
      </div>
      <InkRegion anchor={anchor} frame={tick} freeze={() => seek(tick)}>
        <div className="pm-rail" data-track="rail" onPointerDown={start} onPointerMove={move}>
          <img draggable={false} src={bridge} alt="石桥上的列车从左向右加速" />
          <img
            draggable={false}
            className="pm-train"
            src={engine}
            alt=""
            style={{ left: 3 + 74 * (t / 3) ** 2 + '%' }}
          />
        </div>
        <div className="pm-controls">
          <button
            aria-label={action}
            onClick={() => {
              if (playing) {
                play(false);
                return;
              }
              if (tick === 300 || (clock.current === 0 && tick === 200)) seek(0);
              play(true);
            }}
          >
            {playing ? <Pause /> : tick === 300 ? <RotateCcw /> : <Play />}
            {action}
          </button>
          <input
            aria-label="行驶时间（秒）"
            type="range"
            min={0}
            max={300}
            value={tick}
            aria-valuetext={t.toFixed(2) + ' 秒'}
            onChange={(e) => seek(+e.target.value)}
          />
          <span>t = {t.toFixed(2)} s</span>
        </div>
        <div className="pm-chart" onPointerDown={start} onPointerMove={move}>
          <Chart g={g} tick={tick} />
        </div>
      </InkRegion>
      <div className="pm-caption">拖动火车，让 B 沿曲线靠近 A (2, 8)，观察割线如何趋近切线。</div>
      <div className="pm-frames">
        {frames.length > 0 && '回看批注'}
        {frames.map((f) => (
          <button key={f} aria-pressed={tick === f} onClick={() => seek(f)}>
            {(f / 100).toFixed(2)} s
          </button>
        ))}
      </div>
      <div className="wl-tools">
        {quote && (
          <button
            onClick={() =>
              quote(
                [
                  g.prompt,
                  't = ' + t.toFixed(2) + ' s',
                  (rate.secant === null ? '切线' : '割线') +
                    '斜率 = ' +
                    (rate.secant ?? rate.tangent).toFixed(2) +
                    ' m/s',
                ].join('\n'),
              )
            }
          >
            问 AI
          </button>
        )}
      </div>
    </div>
  );
}
