import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { Scene } from '../../../../lib/paper-build';
import { sceneRuntime } from '../../../../lib/paper-runtime';
import { loadFigure, paint } from '../data/paper-canvas';
import { inkFrames } from '../data/paper-ink';
import { InkRegion } from './InkRegion';
import { PaperInk } from './PaperInk';
import './moving-figure.css';

export function MovingFigure({
  scene,
  playback,
  anchor,
}: {
  scene: Scene;
  playback: NonNullable<Scene['playback']>;
  anchor?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const media = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const time = useRef(playback.poster);
  const [playing, play] = useState(!media.matches);
  const [visible, see] = useState(false);
  const [image, show] = useState<HTMLImageElement>();
  const [failed, fail] = useState(false);
  const { mode, marks } = useContext(PaperInk);
  const inkId = anchor && anchor + ':figure';
  const frames = inkFrames(marks, inkId || '');
  const [held, hold] = useState<number>();
  const frameAt = (p: number) => Math.round(p * playback.seconds * 100);
  const draw = useMemo(() => {
    try {
      return sceneRuntime(scene, !!scene.figure);
    } catch {
      return null;
    }
  }, [scene]);
  useEffect(() => {
    if (!scene.figure) return;
    let current = true;
    void loadFigure(scene.figure).then(
      (img) => {
        if (current) show(img);
      },
      () => {
        if (current) fail(true);
      },
    );
    return () => {
      current = false;
    };
  }, [scene.figure]);
  useEffect(() => {
    if (!canvas.current) return;
    let onScreen = false;
    const update = () => see(onScreen && !document.hidden);
    const reduce = () => {
      if (media.matches) play(false);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        onScreen = entries[entries.length - 1].intersectionRatio >= 0.2;
        update();
      },
      { threshold: [0, 0.2] },
    );
    observer.observe(canvas.current);
    document.addEventListener('visibilitychange', update);
    media.addEventListener('change', reduce);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      media.removeEventListener('change', reduce);
    };
  }, [media]);
  const ready = !scene.figure || !!image;
  const active = playing && visible && !mode && ready && !failed;
  const render = useMemo(
    () => (phase: number) => {
      if (!canvas.current || !draw || !ready) return;
      try {
        const frame = draw(undefined, phase);
        paint(canvas.current, frame, scene.height, image);
        const input = slider.current;
        if (input) {
          input.value = String(phase);
          input.style.setProperty('--progress', phase * 100 + '%');
          input.setAttribute('aria-valuetext', (phase * playback.seconds).toFixed(1) + ' 秒');
        }
      } catch {
        fail(true);
      }
    },
    [draw, scene.height, image, playback.seconds, ready],
  );
  useLayoutEffect(() => {
    render(time.current);
    if (!active) return;
    let last = performance.now(),
      frame = 0;
    const tick = (now: number) => {
      if (now - last >= 1000 / 65) {
        time.current = (time.current + Math.min(64, now - last) / (playback.seconds * 1000)) % 1;
        last = now;
        render(time.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, render, playback.seconds]);
  const pause = () => {
    hold(frameAt(time.current));
    play(false);
  };
  function seek(t: number) {
    hold(frameAt(t));
    time.current = t;
    render(t);
  }
  return (
    <figure className="ps-film" aria-label={scene.title}>
      <InkRegion
        anchor={inkId}
        frame={playing ? -1 : held}
        captureFrame={() => frameAt(time.current)}
        freeze={pause}
      >
        <div className="ps-sheet" style={{ aspectRatio: '640 / ' + scene.height }}>
          <canvas ref={canvas} role="img" aria-label={scene.prompt} />
          {(!draw || failed) && <span role="alert">暂时无法播放，请查看静态讲义。</span>}
        </div>
      </InkRegion>
      <div className="ps-transport">
        <button
          type="button"
          disabled={!!mode || failed || !draw}
          aria-label={playing && !mode ? '暂停插图' : '播放插图'}
          onClick={() => play(!playing)}
        >
          {playing && !mode ? <Pause /> : <Play />}
        </button>
        <div className="ps-scrub">
          {frames.map((f) => (
            <button
              type="button"
              key={f}
              className="ps-cue"
              style={{ left: (100 * f) / (playback.seconds * 100) + '%' }}
              aria-label={'回看批注 ' + (f / 100).toFixed(2) + ' 秒'}
              title={'回看批注 ' + (f / 100).toFixed(2) + ' 秒'}
              onClick={() => {
                pause();
                seek(f / (playback.seconds * 100));
              }}
            />
          ))}
          <input
            aria-label="插图进度"
            ref={slider}
            type="range"
            min={0}
            max={1}
            step={0.001}
            disabled={!!mode || failed || !draw}
            onPointerDown={pause}
            onChange={(e) => {
              pause();
              seek(e.currentTarget.valueAsNumber);
            }}
          />
        </div>
        <button
          type="button"
          disabled={!!mode || failed || !draw}
          aria-label="从头播放"
          onClick={() => {
            seek(0);
            play(true);
          }}
        >
          <RotateCcw />
        </button>
      </div>
    </figure>
  );
}
