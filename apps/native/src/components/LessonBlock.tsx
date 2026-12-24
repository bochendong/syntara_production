import {
  ChevronRight,
  MessageCircleMore,
  RotateCcw,
  ChevronLeft,
  ChevronsDown,
} from 'lucide-react';
import { useLayoutEffect, useState, useRef, useCallback, type ReactNode } from 'react';
import { InkRegion } from './InkRegion';

import { PaperScene } from './PaperScene';
import { TrainLesson } from './TrainLesson';
import { alignDerivations, renderFormula } from './lesson-math';
import './lesson-math.css';
import {
  expression,
  round,
  slopes,
  stepIndex,
  values,
  type Graph,
  type TeachingActivity,
} from '../data/teaching';
import { chartHeight, geometry, plotURL } from '../data/teaching-graph';
import './word-lesson.css';

function Formula({ source, display }: { source: string; display: boolean }) {
  const render = useCallback(
    (host: HTMLSpanElement | null) => {
      if (!host) return;
      try {
        renderFormula(host, source, display);
      } catch {
        host.textContent = source;
      }
    },
    [source, display],
  );
  return <span className={display ? 'wl-display' : 'wl-inline'} ref={render} />;
}

export function MathText({ text }: { text: string }) {
  const parts = text.split('$');
  if (parts.length % 2 === 0) return <>{text}</>;
  const display = parts.length === 3 && !parts[0].trim() && !parts[2].trim();
  return <>{parts.map((s, i) => (i % 2 ? <Formula key={i} source={s} display={display} /> : s))}</>;
}
function load(key?: string) {
  try {
    return key ? JSON.parse(localStorage.getItem(key) || 'null') : null;
  } catch {
    return null;
  }
}
function Parameter({
  name,
  value,
  min,
  max,
  step,
  change,
}: {
  name: 'a' | 'h';
  value: number;
  min: number;
  max: number;
  step: number;
  change: (n: number) => void;
}) {
  return (
    <label className="wl-parameter" data-param={name}>
      <span>
        <i>{name}</i> = {round(value)}
      </span>
      <span className="wl-track">
        <span style={{ width: ((value - min) / (max - min)) * 100 + '%' }} />
        <input
          type="range"
          aria-label={name}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => change(e.target.valueAsNumber)}
        />
      </span>
    </label>
  );
}
function SlopeComparison({ g, x, h }: { g: Graph; x: number; h: number }) {
  const { tangent, secant } = slopes(g, x, h);
  const issue =
    secant === null
      ? 'h 为 0，割线斜率无定义'
      : x + h < g.min || x + h > g.max
        ? '第二点超出定义域'
        : '';
  return (
    <div className="wl-readout" aria-live="polite" aria-atomic="true">
      <div>
        <span>切线斜率</span>
        <MathText text={"$f'(a)=$"} />
        <b>{round(tangent)}</b>
      </div>
      <div>
        <span>割线斜率</span>
        {issue ? (
          <small>{issue}</small>
        ) : (
          <>
            <MathText text={'$\\dfrac{f(a+h)-f(a)}{h}=$'} />
            <b>{round(secant!)}</b>
          </>
        )}
      </div>
    </div>
  );
}
export function Diagram({
  g,
  x,
  h,
  update,
}: {
  g: Graph;
  x: number;
  h: number;
  update: (x: number, h: number) => void;
}) {
  const chart = geometry(g, x, h, true);
  const { dots } = chart;
  const range = g.max - g.min;
  const limit = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const dragging = useRef<{ i: number; pointer: number } | null>(null);
  function move(i: number, u: number) {
    const snap = round(Math.round(u / g.step) * g.step);
    if (i) update(x, round(limit(snap, g.min - x, g.max - x)));
    else update(limit(snap, g.min, g.max), h);
  }
  return (
    <div className="wl-chart">
      <div className="wl-chart-head">
        <MathText text={expression(g)} />
        <div className="wl-legend">
          <span>切线</span>
          <span>割线</span>
        </div>
      </div>
      <div
        className="wl-figure"
        onLostPointerCapture={() => {
          dragging.current = null;
        }}
        onPointerMove={(e) => {
          const drag = dragging.current;
          if (!drag || drag.pointer !== e.pointerId) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const value = g.min + ((((e.clientX - rect.left) / rect.width) * 600 - 42) / 520) * range;
          move(drag.i, value - (drag.i ? x : 0));
        }}
      >
        <img draggable={false} alt={values(g, x, h)} src={plotURL(g, x, h, true)} />
        {dots.map(
          (d, i) =>
            d.y >= 14 &&
            d.y <= chart.bottom + 1 && (
              <button
                key={d.name}
                type="button"
                className="wl-dot"
                aria-label={'移动点 ' + d.name}
                style={{ left: d.x / 6 + '%', top: (d.y / chartHeight) * 100 + '%' }}
                onPointerDown={(e) => {
                  if (!e.isPrimary) return;
                  dragging.current = { i, pointer: e.pointerId };
                  e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
                }}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                  e.preventDefault();
                  move(i, (i ? h : x) + (e.key === 'ArrowRight' ? g.step : -g.step));
                }}
              />
            ),
        )}
      </div>
      <SlopeComparison g={g} x={x} h={h} />
      <div className="wl-ranges">
        <Parameter
          name="a"
          min={g.min}
          max={g.max}
          step={g.step}
          value={x}
          change={(v) => update(v, h)}
        />
        <Parameter
          name="h"
          min={-range}
          max={range}
          step={g.step}
          value={h}
          change={(v) => update(x, v)}
        />
        <button type="button" title="重置" aria-label="重置" onClick={() => update(g.point, g.h)}>
          <RotateCcw />
        </button>
      </div>
    </div>
  );
}

// The answer is revealed in place. The unread rows reserve their typeset
// height but are outside the scrollable, selectable and accessible history.
function Derivation({
  steps,
  index,
  anchor,
  prompt,
}: {
  steps: string[];
  index: number;
  anchor?: string;
  prompt: ReactNode;
}) {
  const history = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = history.current!;
    const rows = Array.from(el.parentElement!.querySelectorAll<HTMLElement>('.wl-step-row'));
    function layout() {
      alignDerivations(rows);
      // Keep the newest complete rows in view without scrolling the paper.
      // Leave the unused fraction of a row below, instead of cutting off a
      // fraction or radical at the top. DOM rectangles include reader zoom.
      el.style.removeProperty('--wl-tail');
      const last = rows[index];
      if (!last || el.scrollHeight <= el.clientHeight) {
        el.scrollTop = 0;
        return;
      }
      const viewport = el.getBoundingClientRect();
      const scale = viewport.height / el.clientHeight;
      if (!scale) return;
      const bottom = last.getBoundingClientRect().bottom;
      let first = index;
      while (first > 0 && bottom - rows[first - 1].getBoundingClientRect().top <= viewport.height)
        first--;
      const top = rows[first].getBoundingClientRect().top;
      const spare = (viewport.height - (bottom - top)) / scale;
      if (spare < 0) {
        // One step can itself be taller than the reading window.
        el.scrollTop += (top - viewport.top) / scale;
      } else {
        el.style.setProperty('--wl-tail', spare + 'px');
        el.scrollTop = el.scrollHeight;
      }
    }
    layout();
    const observer = new ResizeObserver(layout);
    for (const row of rows) observer.observe(row);
    return () => observer.disconnect();
  }, [index, steps]);
  const lines = steps.map((step, i) => {
    const parts = /^(\$[^$]+\$)(.+)$/.exec(step);
    return (
      <div className="wl-step-row" key={i}>
        <InkRegion anchor={anchor && anchor + ':step:' + i}>
          {!i && prompt}
          <div className="wl-step">
            <MathText text={parts?.[1] ?? step} />
            {parts && (
              <div className="wl-reason">
                <MathText text={parts[2].trim()} />
              </div>
            )}
          </div>
        </InkRegion>
      </div>
    );
  });
  return (
    <div className="wl-sequence">
      <div
        className="wl-history"
        role="region"
        aria-label="已展示的推导"
        ref={history}
        tabIndex={0}
      >
        {lines.slice(0, index + 1)}
      </div>
      <div className="wl-pending" aria-hidden="true" inert>
        {lines.slice(index + 1)}
      </div>
    </div>
  );
}

export function LessonBlock({
  activity: a,
  storage,
  quote,
  page = false,
  derivation,
  anchor,
}: {
  anchor?: string;
  activity: TeachingActivity;
  storage?: string;
  quote?: (text: string) => void;
  page?: boolean;
  derivation?: TeachingActivity;
}) {
  const initial = a.kind === 'steps' ? a.initial - 1 : 0;
  const [state, set] = useState(() => {
    const old = load(storage);
    return {
      index:
        a.kind === 'steps' && Number.isInteger(old?.index)
          ? stepIndex(old.index, a.steps.length)
          : initial,
      open: old?.open === true,
      x:
        a.kind === 'plot'
          ? Number.isFinite(old?.x) && old.x >= a.min && old.x <= a.max
            ? old.x
            : a.point
          : 0,
      h:
        a.kind === 'plot'
          ? Number.isFinite(old?.h) && Math.abs(old.h) <= a.max - a.min
            ? old.h
            : a.h
          : 0,
    };
  });
  const { index, open, x, h } = state;
  function change(update: Partial<typeof state>) {
    const next = { ...state, ...update };
    set(next);
    try {
      if (storage) localStorage.setItem(storage, JSON.stringify(next));
    } catch {
      /* Private browsing still supports this reading session. */
    }
  }
  function tools(current: string, children?: ReactNode) {
    return (
      <div className="wl-tools">
        {children}
        {quote && current.trim() && (
          <button className="wl-ask" onClick={() => quote(current)}>
            <MessageCircleMore />问 AI
          </button>
        )}
      </div>
    );
  }
  const prompt = a.prompt && (
    <div className="wl-text">
      <MathText text={a.prompt} />
    </div>
  );
  if (a.kind === 'steps') {
    const go = (n: number) => change({ index: stepIndex(n, a.steps.length) });
    const last = index === a.steps.length - 1;
    return (
      <div
        className="wl-interactive wl-unit wl-derivation"
        data-complete={a.initial === a.steps.length || undefined}
        data-unit=""
        data-page={page || undefined}
      >
        <Derivation steps={a.steps} index={index} anchor={anchor} prompt={prompt} />
        {tools(
          [a.prompt, '第 ' + (index + 1) + ' 步', a.steps[index]].filter(Boolean).join('\n'),
          <>
            <span className="wl-counter" aria-live="polite">
              <span aria-hidden="true">
                第 {a.steps.length} / {a.steps.length} 步
              </span>
              <span>
                第 {index + 1} / {a.steps.length} 步
              </span>
            </span>
            <button disabled={!index} onClick={() => go(index - 1)}>
              <ChevronLeft />
              上一步
            </button>
            <button className="wl-next" disabled={last} onClick={() => go(index + 1)}>
              下一步
              <ChevronRight />
            </button>
            <button
              className="wl-reveal-all"
              onClick={() =>
                go(last ? (a.initial === a.steps.length ? 0 : initial) : a.steps.length - 1)
              }
            >
              {last ? (
                <>
                  <RotateCcw />
                  {a.initial === a.steps.length ? '分步讲解' : '重置'}
                </>
              ) : (
                <>
                  <ChevronsDown />
                  全部展开
                </>
              )}
            </button>
          </>,
        )}
      </div>
    );
  }
  if (a.kind === 'answer') {
    const lines = open ? a.answer.split('\n') : [''];
    return (
      <div className="wl-interactive">
        {lines.map((line, i) => (
          <div key={i} className="wl-unit" data-unit="" data-page={(!i && page) || undefined}>
            {!i && (
              <>
                <InkRegion anchor={anchor && anchor + ':question'}>
                  {prompt}
                  {Array.from({ length: a.lines }, (_, j) => (
                    <div key={j} className="wl-line" />
                  ))}
                </InkRegion>
                <button
                  className="wl-answer"
                  aria-expanded={open}
                  onClick={() => change({ open: !open })}
                >
                  <ChevronRight /> 解答{a.access === 'teacher' ? ' · 仅教师' : ''}
                </button>
              </>
            )}
            {open && (
              <div className="wl-text">
                <InkRegion anchor={anchor && anchor + ':answer:' + i}>
                  <MathText text={line} />
                </InkRegion>
              </div>
            )}
            {a.prompt &&
              i === lines.length - 1 &&
              tools(a.prompt + (open && a.access === 'self' ? '\n' + a.answer : ''))}
          </div>
        ))}
      </div>
    );
  }
  if (a.kind === 'scene')
    return (
      <div className="wl-interactive wl-unit wl-plot" data-unit="" data-page={page || undefined}>
        <h2>
          <span>{a.teacherOnly ? '教师图解' : a.playback ? '图解' : '探究'}</span>
          {a.title}
        </h2>
        {prompt}
        <PaperScene scene={a} storage={storage} anchor={anchor} />
      </div>
    );
  if (a.motion)
    return (
      <div className="wl-interactive wl-unit wl-plot" data-unit="" data-page={page || undefined}>
        <TrainLesson g={a} motion={a.motion} anchor={anchor} quote={quote} />
      </div>
    );
  const details = derivation?.kind === 'steps' ? derivation : null;
  return (
    <>
      <div className="wl-interactive wl-unit wl-plot" data-unit="" data-page={page || undefined}>
        <h2>
          {a.section && <span>{a.section}</span>}切线与割线 <em>Tangents and Secants</em>
        </h2>
        {prompt || (
          <div className="wl-text">
            拖动点 <i>B</i>，观察割线的斜率如何趋近于切线的斜率。
          </div>
        )}
        <Diagram g={a} x={x} h={h} update={(x, h) => change({ x, h })} />
        {tools(
          [a.prompt, expression(a), values(a, x, h)].join('\n'),
          details && (
            <button
              type="button"
              className="wl-disclose"
              aria-expanded={open}
              onClick={() => change({ open: !open })}
            >
              <ChevronRight /> {open ? '收起推导' : '查看推导'}
              <span>共 {details.steps.length} 步</span>
            </button>
          ),
        )}
      </div>
      {open && details && (
        <LessonBlock
          activity={details}
          anchor={anchor && anchor + ':proof'}
          storage={storage && storage + ':proof:' + a.proof}
          quote={quote}
        />
      )}
    </>
  );
}
