import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronRight, Pause, Play, Sparkles } from 'lucide-react';
import type { LocalStudyMemory } from '../domain/models';
import { memoryMarble, marbleImages } from '../lib/learning-action-marbles';
import { relatedMemories } from '../lib/memory-links';
import type { MemoryLibrary } from './useMemoryLibrary';
import './memory-view.css';

const positions = [
  [18, 26],
  [82, 64],
  [81, 25],
  [19, 65],
];
const tau = Math.PI * 2;
const hue = { purple: 0, blue: -36, pink: 65, amber: 145, green: -100 };

// Project a rippling spherical mesh inside the selected memory.
function paint(
  ctx: CanvasRenderingContext2D,
  angle: number,
  tilt: number,
  time: number,
  count: number,
) {
  const { width, height } = ctx.canvas;
  const unit = Math.min(height / 4.1, width / 6.2);
  ctx.setTransform(unit, 0, 0, unit, width / 2, height / 2);
  ctx.clearRect(-width / unit, -height / unit, (2 * width) / unit, (2 * height) / unit);
  function glow(x: number, y: number, r: number, color: string) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function dot(x: number, y: number, r: number, color: string | CanvasGradient) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 1; i < 180; i++) {
    const x = ((((i * 0.618034) % 1) - 0.5) * width) / unit;
    const y = ((((Math.sin(i * 71.7) * 423.43) % 1) * height) / unit) * 0.5;
    ctx.globalAlpha = 0.44 + 0.28 * Math.sin(i + time);
    dot(x, y, 0.004 + (i % 6) * 0.0016, '#cccaff');
  }
  ctx.globalAlpha = 1;
  // Project the same anchors used by the accessible HTML buttons.
  for (let i = 0; i < Math.min(count, positions.length); i++) {
    const [left, top] = positions[i];
    const x = ((left / 100 - 0.5) * width) / unit;
    const y = ((top / 100 - 0.5) * height) / unit;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(x / 2, y, x, y);
    ctx.strokeStyle = '#bbccffb8';
    ctx.lineWidth = 0.014;
    ctx.stroke();
    const t = (time * 0.18 + i * 0.29) % 1;
    const px = x * t,
      py = y * t * (2 - t);
    glow(px, py, 0.115, '#afaaff');
    dot(px, py, 0.019, '#fff');
  }
  ctx.globalCompositeOperation = 'source-over';
  const shell = ctx.createRadialGradient(-0.28, -0.34, 0, 0, 0, 1);
  ['#5140af', '#271c78', '#201859', '#6747cc', '#c3b9ff'].forEach((c, i) =>
    shell.addColorStop([0, 0.56, 0.8, 0.965, 1][i], c),
  );
  dot(0, 0, 1, shell);
  ctx.globalCompositeOperation = 'lighter';
  glow(0.37, 0.48, 0.78, '#b13abb');
  glow(-0.52, -0.37, 0.66, '#2265ba');
  const ct = Math.cos(tilt),
    st = Math.sin(tilt);
  for (let j = -24; j <= 24; j++) {
    const lat = j * 0.057;
    ctx.beginPath();
    for (let k = 0; k <= 100; k++) {
      const a = (tau * k) / 100;
      const b = lat + 0.31 * Math.cos(lat) * Math.sin(a * 3 + lat * 2 + time * 0.65);
      const r = 0.83 + 0.105 * Math.sin(2 * a - 3 * lat + time * 0.5);
      const x = r * Math.cos(b) * Math.cos(a + angle);
      const z = r * Math.cos(b) * Math.sin(a + angle);
      const y = r * Math.sin(b);
      const perspective = 3.6 / (3.6 - z * ct - y * st);
      ctx.lineTo(x * perspective, (y * ct - z * st) * perspective);
    }
    ctx.strokeStyle = j < 0 ? '#77deff' : '#e798ff';
    ctx.globalAlpha = 0.18 + 0.2 * Math.pow(Math.cos(lat * 6 + time), 6);
    ctx.lineWidth = 0.011;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  glow(0, 0, 0.46, '#8976ff');
  glow(0, 0, 0.14, '#fffaff');
  glow(-0.46, -0.76, 0.18, '#abcaff');
  glow(0.67, 0.7, 0.23, '#ff92e9');
}

function MemoryOrb({
  active,
  links,
  open,
  name,
}: {
  active: boolean;
  links: ReturnType<typeof relatedMemories>;
  open: MemoryLibrary['open'];
  name: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rotation = useRef({ x: 0, y: 0, t: 0 });
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!active || !el || !ctx) return;
    const state = rotation.current;
    let frame = 0,
      last = 0;
    const draw = () =>
      paint(
        ctx,
        state.x + 0.32 * state.t,
        0.38 + state.y + 0.18 * Math.sin(0.5 * state.t),
        state.t,
        links.length,
      );
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 2);
      el.width = Math.max(1, Math.round(el.clientWidth * scale));
      el.height = Math.max(1, Math.round(el.clientHeight * scale));
      draw();
    });
    resize.observe(el);
    function tick(now: number) {
      if (now - last >= 32) {
        state.t += Math.min(64, now - last) / 1000;
        last = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    }
    if (!paused) frame = requestAnimationFrame(tick);
    let x = 0,
      y = 0;
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      x = e.clientX;
      y = e.clientY;
    };
    el.onpointermove = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      state.x += (e.clientX - x) * 0.018;
      state.y = Math.min(1, Math.max(-1, state.y + (e.clientY - y) * 0.014));
      x = e.clientX;
      y = e.clientY;
      draw();
    };
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      el.onpointerdown = el.onpointermove = null;
    };
  }, [active, paused, links.length]);
  const label = paused ? '播放动画' : '暂停动画';
  return (
    <div className="mv-sky">
      <canvas ref={canvas} aria-hidden="true" title="拖动旋转记忆球" />
      <span>
        <Sparkles size={15} />
        记忆关联 · {links.length}
      </span>
      <button type="button" title={label} aria-label={label} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
      {links.slice(0, 4).map(({ memory, reasons }, i) => {
        const [x, y] = positions[i];
        const name = memory.title || memory.text;
        return (
          <button
            className="mv-node"
            type="button"
            key={memory.id}
            style={{ left: x + '%', top: y + '%' }}
            title={name + ' · ' + reasons.join('、')}
            onClick={() => open(memory)}
          >
            <img src={marbleImages[memoryMarble(memory.kind).color]} alt="" />
            <b>{name}</b>
            <small>{reasons[0]}</small>
          </button>
        );
      })}
      <div className="mv-focus">{name}</div>
    </div>
  );
}

export function MemoryView({
  active,
  course,
  memory,
  library,
  children,
}: {
  active: boolean;
  course: string;
  memory: LocalStudyMemory;
  library: Pick<MemoryLibrary, 'memories' | 'open' | 'sources'>;
  children: React.ReactNode;
}) {
  const type = memoryMarble(memory.kind);
  const links = active ? relatedMemories(memory, library.memories) : [];
  const demo = memory.source === 'local-demo';
  const sources = active ? library.sources(memory) : [];
  return (
    <section
      className="mv-reader"
      style={{ '--mv-hue': hue[type.color] + 'deg' } as React.CSSProperties}
    >
      <MemoryOrb
        active={active}
        links={links}
        open={library.open}
        name={memory.title || memory.text}
      />
      <div className="mv-meta">
        <span>
          <img src={marbleImages[type.color]} alt="" />
          {memory.source === 'practice-progress'
            ? '练习记录'
            : memory.kind === 'solution_help'
              ? '查看解析'
              : type.label}
        </span>
        <BookOpen size={14} />
        <strong>{course}</strong>
        {demo ? (
          <small>演示数据</small>
        ) : (
          <time>{new Date(memory.updatedAt).toLocaleDateString('zh-CN')}</time>
        )}
      </div>
      {memory.title && <h2>{memory.title}</h2>}
      {children}
      <div className="mv-section">
        <h3>
          关联记忆 <small>{links.length}</small>
        </h3>
        {!links.length && <p>还没有找到共同的题目、知识点、对话或笔记。</p>}
        {links.slice(0, 4).map(({ memory: other, reasons }) => (
          <button type="button" key={other.id} onClick={() => library.open(other)}>
            <img src={marbleImages[memoryMarble(other.kind).color]} alt="" />
            <strong>{other.title || other.text}</strong>
            <small>{reasons.slice(0, 2).join(' · ')}</small>
            <ChevronRight size={15} />
          </button>
        ))}
        {links.length > 4 && (
          <details>
            <summary>另有 {links.length - 4} 条关联</summary>
            {links.slice(4).map(({ memory: other, reasons }) => (
              <button type="button" key={other.id} onClick={() => library.open(other)}>
                <strong>{other.title || other.text}</strong>
                <small>{reasons[0]}</small>
                <ChevronRight size={15} />
              </button>
            ))}
          </details>
        )}
      </div>
      {(sources.length > 0 || memory.reason || memory.question) && (
        <div className="mv-section">
          <h3>记忆来源</h3>
          {memory.reason && <p>{memory.reason}</p>}
          {memory.question && <p>{memory.question}</p>}
          {sources.map(({ label, title, run }, i) => (
            <button type="button" key={i} onClick={run}>
              <small>{label}</small>
              <strong>{title}</strong>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
