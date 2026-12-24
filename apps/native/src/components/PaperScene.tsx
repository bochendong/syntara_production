import { useMemo, useEffect, useRef, useState, useLayoutEffect } from 'react';
import { MovingFigure } from './MovingFigure';
import { RotateCcw } from 'lucide-react';
import { InkRegion } from './InkRegion';

import { loadFigure, paint } from '../data/paper-canvas';
import { sceneRuntime, type Answers, type Control } from '../../../../lib/paper-runtime';
import type { Scene } from '../../../../lib/paper-build';
import type { Value } from '../../../../lib/paper-language';
import './paper-scene.css';

function restore(key?: string): Answers {
  try {
    return new Map(key ? JSON.parse(localStorage.getItem(key) || '[]') : []);
  } catch {
    return new Map();
  }
}
function ElementControl({
  control: c,
  height,
  change,
}: {
  control: Control;
  height: number;
  change: (id: string, value: Value) => void;
}) {
  const { id, x, y, w, value, kind, label, bounds: b } = c;
  const style = {
    left: x / 6.4 + '%',
    top: (y * 100) / height + '%',
    width: w / 6.4 + '%',
    height: ((kind === 'handle' ? 24 : 32) * 100) / height + '%',
  };
  if (kind === 'check')
    return (
      <label style={style}>
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => change(id, e.target.checked)}
        />
        {label}
      </label>
    );
  if (kind === 'range')
    return (
      <input
        style={style}
        type="range"
        aria-label={label}
        min={b[0]}
        max={b[1]}
        step={b[2]}
        value={Number(value)}
        onChange={(e) => change(id, e.target.valueAsNumber)}
      />
    );
  if (kind === 'field')
    return (
      <input
        style={style}
        type="text"
        maxLength={100}
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        value={String(value)}
        onChange={(e) => change(id, e.target.value)}
      />
    );
  const move = (px: number, py: number) =>
    change(id, [Math.max(b[0], Math.min(b[2], px)), Math.max(b[1], Math.min(b[3], py))]);
  return (
    <button
      className="ps-handle"
      style={style}
      type="button"
      aria-label={label}
      onKeyDown={(e) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        move(
          x + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
          y + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'),
        );
      }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const r = e.currentTarget.parentElement!.getBoundingClientRect();
        move(((e.clientX - r.left) * 640) / r.width, ((e.clientY - r.top) * height) / r.height);
      }}
    />
  );
}
export function PaperScene({
  scene,
  storage,
  anchor,
}: {
  scene: Scene;
  storage?: string;
  anchor?: string;
}) {
  if (scene.playback)
    return <MovingFigure scene={scene} playback={scene.playback} anchor={anchor} />;
  return <ExerciseScene scene={scene} storage={storage} anchor={anchor} />;
}
function ExerciseScene({
  scene,
  storage,
  anchor,
}: {
  scene: Scene;
  storage?: string;
  anchor?: string;
}) {
  const el = useRef<HTMLCanvasElement>(null);
  const key = storage && storage + ':scene';
  const [answers, set] = useState(() => restore(key));
  const [image, show] = useState<HTMLImageElement>();
  const [missing, fail] = useState(false);
  const [warning, warn] = useState('');
  useEffect(() => {
    if (!scene.figure) return;
    let active = true;
    void loadFigure(scene.figure).then(
      (img) => {
        if (active) show(img);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [scene.figure]);
  const run = useMemo(() => {
    try {
      return sceneRuntime(scene, !!scene.figure);
    } catch {
      return null;
    }
  }, [scene]);
  const frame = useMemo(() => {
    try {
      return run?.(answers);
    } catch {
      return undefined;
    }
  }, [answers, run]);
  useLayoutEffect(() => {
    if (frame && el.current) paint(el.current, frame, scene.height, image);
  }, [scene.height, frame, image]);
  function save(next: Answers) {
    set(next);
    try {
      if (key) localStorage.setItem(key, JSON.stringify([...next]));
      warn('');
    } catch {
      warn('当前作答仅在本次阅读中保留');
    }
  }
  function change(id: string, v: Value) {
    const next = new Map(answers).set(id, v);
    try {
      run?.(next);
      save(next);
    } catch {
      warn('该值无法计算，请换一个值');
    }
  }
  return (
    <>
      <InkRegion anchor={anchor && anchor + ':scene'}>
        <div className="ps-sheet" style={{ aspectRatio: '640 / ' + scene.height }}>
          {frame && !missing ? (
            <>
              <canvas ref={el} aria-label={scene.title} role="img" />
              <span className="ps-description">
                {frame.drawing
                  .map((d) => (d.kind === 'text' ? d.text : ''))
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {frame.controls.map((c) => (
                <ElementControl key={c.id} control={c} height={scene.height} change={change} />
              ))}
            </>
          ) : (
            <div role="alert">演示无法运行，请查看静态版。</div>
          )}
        </div>
      </InkRegion>
      <div className="wl-tools">
        <button type="button" onClick={() => save(new Map())}>
          <RotateCcw />
          重置输入
        </button>
        <span role="status">{warning}</span>
      </div>
    </>
  );
}
