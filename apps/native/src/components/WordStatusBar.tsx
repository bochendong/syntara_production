import { Cloud, CloudCheck, CloudOff, Minus, Plus } from 'lucide-react';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SuperDocInstance } from '@superdoc/react';
import type { ZoomSlice } from 'superdoc/ui';
import { MAX_ZOOM, MIN_EXAM_ZOOM, MIN_ZOOM } from './word-zoom';
import { ExamSection } from './word-editor/ribbon-extension';
import { wordModeIcons } from './WordRibbonActions';
import './word-status-bar.css';

export type HandoutLocation = { course: string; name: string; draft?: boolean };

export function WordModeStatus({
  mode,
  location,
}:
  | { mode: '编辑模式' | '预览模式'; location?: HandoutLocation | string }
  | { mode: '做题模式'; location: string }) {
  const Icon =
    mode === '做题模式'
      ? wordModeIcons.做题
      : mode === '编辑模式'
        ? wordModeIcons.编辑
        : wordModeIcons.预览;
  const path =
    typeof location === 'string'
      ? location
      : location &&
        [location.course, '讲义', location.draft && '草稿', location.name]
          .filter(Boolean)
          .join(' › ');
  return (
    <>
      <span className="word-mode" role="status" title={path}>
        <Icon size={15} aria-hidden />
        {mode}
      </span>
      {path && (
        <span className="word-path" title={path}>
          {path}
        </span>
      )}
    </>
  );
}

export function WordSyncStatus({ label, detail }: { label?: string; detail?: string }) {
  const text = [label, detail !== label && detail].filter(Boolean).join(' · ');
  if (!text) return null;
  const error = /失败|无法|未能|离线/.test(text);
  const Icon = error
    ? CloudOff
    : /已同步/.test(text) && !/待|同步中/.test(text)
      ? CloudCheck
      : Cloud;
  return (
    <span
      className="word-sync"
      role="status"
      title={text}
      aria-label={text}
      data-error={error || undefined}
    >
      <Icon size={16} aria-hidden />
      <span>{text}</span>
    </span>
  );
}

type Props = {
  percent: number;
  min?: number;
  disabled?: boolean;
  setPercent: (value: number) => void;
  menu: ReactNode;
  children?: ReactNode;
};

export default function WordStatusBar({
  percent,
  min = MIN_ZOOM,
  disabled,
  setPercent,
  menu,
  children,
}: Props) {
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function step(delta: number) {
    cancelAnimationFrame(frame.current);
    setPercent(Math.max(min, Math.min(MAX_ZOOM, percent + delta)));
  }
  return (
    <footer className="word-status-bar" aria-label="Word 状态栏">
      {children}
      <div className="word-status-zoom" role="group" aria-label="缩放和显示设置">
        <button
          type="button"
          aria-label="缩小"
          title="缩小"
          disabled={disabled || percent <= min}
          onClick={() => step(-10)}
        >
          <Minus size={15} />
        </button>
        <input
          type="range"
          min={min}
          max={MAX_ZOOM}
          value={percent}
          aria-label="缩放比例"
          aria-valuetext={percent + '%'}
          disabled={disabled}
          onChange={(event) => {
            const value = event.currentTarget.valueAsNumber;
            cancelAnimationFrame(frame.current);
            frame.current = requestAnimationFrame(() => setPercent(value));
          }}
        />
        <button
          type="button"
          aria-label="放大"
          title="放大"
          disabled={disabled || percent >= MAX_ZOOM}
          onClick={() => step(10)}
        >
          <Plus size={15} />
        </button>
        <label title="选择缩放比例">
          {percent}%{menu}
        </label>
      </div>
    </footer>
  );
}

export function DocumentStatusBar({
  instance,
  exam,
  children,
}: {
  instance: SuperDocInstance | null;
  exam: boolean;
  children: ReactNode;
}) {
  const section = useContext(ExamSection);
  const [zoom, setZoom] = useState<ZoomSlice>();
  useEffect(() => instance?.ui.zoom.observe(setZoom), [instance]);
  if (section && (!section.active || !section.statusHost)) return null;
  const percent = Math.round(zoom?.value || 100);
  const fit = section ? section.view === 'width' : zoom?.mode === 'fit-width';
  const levels = [25, 50, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300];
  const bar = (
    <WordStatusBar
      percent={percent}
      min={exam ? MIN_EXAM_ZOOM : MIN_ZOOM}
      disabled={!instance}
      setPercent={(n) => instance?.setZoom(n)}
      menu={
        <select
          aria-label="文档缩放"
          value={fit ? 0 : percent}
          disabled={!instance}
          onChange={(event) => {
            const n = Number(event.target.value);
            if (n) instance?.setZoom(n);
            else if (section) section.zoom.select('width');
            else instance?.setZoomMode('fit-width');
          }}
        >
          <option value={0}>适应宽度</option>
          {!fit && !levels.includes(percent) && <option value={percent}>{percent}%</option>}
          {levels.map((n) => (
            <option key={n} value={n}>
              {n}%
            </option>
          ))}
        </select>
      }
    >
      {children}
    </WordStatusBar>
  );
  return section?.statusHost ? createPortal(bar, section.statusHost) : bar;
}
