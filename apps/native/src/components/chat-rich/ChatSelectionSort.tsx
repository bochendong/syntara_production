import { useChatInteraction } from './chat-interaction';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Code2, ListOrdered, RotateCcw } from 'lucide-react';
import { ChatCodeBlock } from './ChatCodeBlock';
import { selectionCode, selectionFrames, type SelectionExample } from './selection-sort';
import './chat-selection-sort.css';

export const ChatSelectionSort = memo(function ChatSelectionSort({
  example,
  original,
}: {
  example: SelectionExample;
  original?: ReactNode;
}) {
  const { values, order } = example;
  const frames = useMemo(() => selectionFrames(example), [example]);
  const [step, setStep] = useState(0);
  const [panel, setPanel] = useState<'code' | 'rounds' | null>(null);
  const last = frames.length - 1;
  const current = Math.min(step, last);
  const frame = frames[current];
  const { phase, scan, candidate, target, items, pass } = frame;
  const min = order === 'min';
  const placed = phase === 'place';
  const done = current === last;
  const low = Math.min(0, ...values);
  const span = Math.max(1, Math.max(...values) - low);
  const count = values.length;
  const sorted = (position: number) =>
    done || (placed && position === target) || (min ? position < target : position > target);
  const { report } = useChatInteraction();
  const go = (next: number) => {
    const i = Math.max(0, Math.min(last, next));
    setStep(i);
    report('选择排序 ' + values.join(',') + ' 当前第 ' + i + ' 步 ' + JSON.stringify(frames[i]));
  };

  return (
    <figure
      className="chat-sort"
      aria-label="选择排序逐步演示"
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.target instanceof HTMLInputElement ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey
        )
          return;
        if (event.key === 'ArrowRight') go(current + 1);
        else if (event.key === 'ArrowLeft') go(current - 1);
        else return;
        event.preventDefault();
      }}
    >
      <header className="cs-header">
        <strong>选择排序</strong>
        <span>
          第 {pass} / {count - 1} 轮
        </span>
        <button type="button" onClick={() => go(0)} disabled={!current}>
          <RotateCcw size={14} />
          重置
        </button>
      </header>
      <div className="cs-legend">
        <span>
          <i />
          已就位
        </span>
        <span>
          <i />
          {min ? '当前最小' : '当前最大'}
        </span>
        <span>
          <i />
          正在比较
        </span>
      </div>
      <div
        className="cs-chart"
        role="img"
        aria-label={`数组 ${items.map((item) => item.value).join('，')}。已就位 ${items.filter((_, index) => sorted(index)).length} 个。`}
      >
        {items.map(({ id, value }, index) => (
          <div
            className="cs-column"
            key={id}
            style={{ left: `${(index * 100) / count}%`, width: `${100 / count}%` }}
          >
            <div
              className={`cs-bar${sorted(index) ? ' is-fixed' : !placed && index === candidate ? ' is-candidate' : ''}${index === scan ? ' is-scanning' : ''}`}
              style={{ height: `${12 + (88 * (value - low)) / span}%` }}
            >
              <b>{value}</b>
            </div>
          </div>
        ))}
      </div>
      <div className="cs-indices" aria-hidden>
        {values.map((_, index) => (
          <span key={index}>
            {index}
            <b>
              {[
                target === index && 'i',
                scan === index && 'j',
                !placed && candidate === index && order,
              ]
                .filter(Boolean)
                .join(',')}
            </b>
          </span>
        ))}
      </div>
      <div className="cs-readout">
        <span>
          比较 <b>{frame.comparisons}</b> 次
        </span>
        <span>
          交换 <b>{frame.swaps}</b> 次
        </span>
        <span>i = {target}</span>
        <span>j = {scan ?? '–'}</span>
        <span>
          {order}_index = {placed ? '–' : candidate}
        </span>
      </div>
      <div className="cs-explain" role="status" aria-atomic="true">
        <strong>{done ? '完成' : placed ? '就位' : scan === null ? '开始' : '比较'}</strong>
        {frame.explanation}
      </div>
      <div className="cs-track">
        <input
          aria-label="演示进度"
          type="range"
          min={0}
          max={last}
          value={current}
          onChange={(e) => go(e.currentTarget.valueAsNumber)}
        />
        <span>
          第 {current} / {last} 步
        </span>
      </div>
      <div className="cs-control">
        <button type="button" onClick={() => go(current - 1)} disabled={!current}>
          <ChevronLeft size={16} />
          上一步
        </button>
        <button type="button" onClick={() => go(done ? 0 : current + 1)}>
          {done ? (
            <>
              再看一遍
              <RotateCcw size={15} />
            </>
          ) : (
            <>
              下一步
              <ChevronRight size={16} />
            </>
          )}
        </button>
      </div>
      <div className="cs-toggle">
        <button
          type="button"
          aria-expanded={panel === 'rounds'}
          onClick={() => setPanel(panel === 'rounds' ? null : 'rounds')}
        >
          <ListOrdered size={16} />
          每轮结果
        </button>
        <button
          type="button"
          aria-expanded={panel === 'code'}
          onClick={() => setPanel(panel === 'code' ? null : 'code')}
        >
          <Code2 size={16} />
          Python 代码
        </button>
      </div>
      {panel === 'code' && (
        <ChatCodeBlock code={selectionCode(order)} language="python" activeLine={frame.line} />
      )}
      {panel === 'rounds' && (
        <div className="cs-rounds">
          {frames.map((row, index) =>
            row.phase === 'compare' ? null : (
              <button
                type="button"
                key={index}
                aria-current={index === current ? 'step' : undefined}
                onClick={() => go(index)}
              >
                <span>{index === 0 ? '初始' : `第 ${row.pass} 轮`}</span>
                {row.items.map(({ value }, k) => (
                  <b
                    key={k}
                    className={
                      index === last || (index > 0 && (min ? k <= row.target : k >= row.target))
                        ? 'is-fixed'
                        : ''
                    }
                  >
                    {value}
                  </b>
                ))}
              </button>
            ),
          )}
        </div>
      )}
      {original && (
        <details>
          <summary>查看原演示</summary>
          {original}
        </details>
      )}
    </figure>
  );
});
