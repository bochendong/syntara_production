import { useEffect, useId, useState } from 'react';
import {
  ChartColumn,
  ChartLine,
  ChevronLeft,
  ChevronRight,
  Layers2,
  RefreshCw,
} from 'lucide-react';
import {
  usageIntervals,
  type UsageInterval,
  type UsagePoint,
  type UsageTrend,
} from '../lib/usage-trend';
import styles from './usage-trend.module.css';

const metrics = {
  estimatedCostUsd: '预估成本',
  requestCount: '请求次数',
  totalTokens: '模型 Tokens',
};
type Metric = keyof typeof metrics;
type Loader = (interval: UsageInterval, offset: number) => Promise<UsageTrend>;
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });
const axis = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 4 });

function format(value: number, metric: Metric, short = false) {
  const usd = metric === 'estimatedCostUsd';
  if (short && value >= 10000) return (usd ? '$' : '') + compact.format(value);
  if (usd && value > 0 && value < 0.0001) return '<$0.0001';
  if (usd)
    return (
      '$' +
      value.toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: value < 1 ? 4 : 2,
      })
    );
  return number.format(value);
}

function label(date: string, interval: UsageInterval, full = false) {
  if (interval === 'year') return date.slice(0, 4);
  if (interval === 'month') return full ? date.slice(0, 7) : Number(date.slice(5, 7)) + '月';
  if (!full) return Number(date.slice(5, 7)) + '/' + Number(date.slice(8));
  if (interval === 'day') return date;
  const sunday = new Date(date);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return date + ' – ' + sunday.toISOString().slice(5, 10);
}

function sum(points: UsagePoint[], metric: Metric) {
  return points.reduce((total, point) => total + point[metric], 0);
}

function change(total: number, prior: number) {
  if (!prior) return total ? '新增' : '持平';
  const delta = (total / prior - 1) * 100;
  if (delta > 9999) return '↑ >9,999%';
  return Math.abs(delta) < 0.05
    ? '持平'
    : (delta > 0 ? '↑ ' : '↓ ') + number.format(Math.abs(delta)) + '%';
}

function scale(max: number, metric: Metric) {
  const unit = 10 ** Math.floor(Math.log10(max / 4 || 1));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * unit >= max / 4) ?? 10;
  return (
    4 * (metric === 'estimatedCostUsd' ? Math.max(0.0001, step * unit) : Math.ceil(step * unit))
  );
}

export function UsageTrendPanel({
  title,
  load,
  revision = 0,
}: {
  title: string;
  load: Loader;
  revision?: number;
}) {
  const [interval, setIntervalKey] = useState<UsageInterval>('day');
  const [offset, setOffset] = useState(0);
  const [line, setLine] = useState(false);
  const [metric, setMetric] = useState<Metric>('estimatedCostUsd');
  const [compare, setCompare] = useState(false);
  const [retry, setRetry] = useState(0);

  const key = [interval, offset, revision, retry].join('-');
  const [result, setResult] = useState<{ key: string; data: UsageTrend | null } | null>(null);
  useEffect(() => {
    let active = true;
    void load(interval, offset)
      .then((data) => {
        if (active) setResult({ key, data });
      })
      .catch(() => {
        if (active) setResult({ key, data: null });
      });
    return () => {
      active = false;
    };
  }, [load, interval, offset, key]);

  const data = result?.key === key ? result.data : null;
  const failed = result?.key === key && !data;
  const unit = usageIntervals[interval].label;
  const current = data?.current ?? [];
  const previous = data?.previous ?? [];
  const total = sum(current, metric);
  const requests = sum(current, 'requestCount');
  const peak = current.length
    ? current.reduce((best, p) => (p[metric] > best[metric] ? p : best))
    : null;
  return (
    <section className={styles.panel} aria-label={title}>
      <div className={styles.inner}>
        <div className={styles.header}>
          <h2>{title}</h2>
          <div className={styles.segment} role="group" aria-label="统计粒度">
            {(Object.keys(usageIntervals) as UsageInterval[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={interval === key}
                onClick={() => {
                  if (interval !== key) {
                    setIntervalKey(key);
                    setOffset(0);
                  }
                }}
              >
                {usageIntervals[key].label}
              </button>
            ))}
          </div>
        </div>
        {!data ? (
          <div className={styles.status} role="status">
            {failed ? (
              <>
                暂时无法读取用量趋势
                <button type="button" onClick={() => setRetry(retry + 1)}>
                  <RefreshCw size={14} />
                  重试
                </button>
              </>
            ) : (
              '正在读取趋势…'
            )}
          </div>
        ) : (
          <>
            <div className={styles.range}>
              <button
                type="button"
                aria-label="上一时间段"
                disabled={offset >= 99}
                onClick={() => setOffset(offset + 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <span aria-live="polite">
                {current[0].date} – {data.through.slice(0, 10)} · UTC
              </span>
              <button
                type="button"
                aria-label="下一时间段"
                disabled={!offset}
                onClick={() => setOffset(offset - 1)}
              >
                <ChevronRight size={16} />
              </button>
              {!!offset && (
                <button type="button" onClick={() => setOffset(0)}>
                  回到最近
                </button>
              )}
            </div>
            <div className={styles.metrics} role="group" aria-label="图表指标">
              {(Object.keys(metrics) as Metric[]).map((key) => {
                const value = sum(current, key);
                const prior = sum(previous, key);
                return (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={key === metric}
                    onClick={() => setMetric(key)}
                    title={metrics[key] + ' ' + format(value, key) + '，上期 ' + format(prior, key)}
                  >
                    <span>{metrics[key]}</span>
                    <strong>{format(value, key, true)}</strong>
                    <small>
                      较上期 <b>{change(value, prior)}</b>
                    </small>
                  </button>
                );
              })}
            </div>
            <div className={styles.toolbar}>
              <span>
                <i />
                {metrics[metric]}
              </span>
              <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>
                <Layers2 size={14} />
                对比上期
              </button>
              <div className={styles.segment} role="group" aria-label="图表类型">
                <button
                  type="button"
                  aria-label="柱状图"
                  title="柱状图"
                  aria-pressed={!line}
                  onClick={() => setLine(false)}
                >
                  <ChartColumn size={16} />
                </button>
                <button
                  type="button"
                  aria-label="折线图"
                  title="折线图"
                  aria-pressed={line}
                  onClick={() => setLine(true)}
                >
                  <ChartLine size={16} />
                </button>
              </div>
            </div>
            <Plot {...{ current, previous, metric, line, interval, compare }} live={!offset} />
            <div className={styles.note}>
              {compare && (
                <span>
                  上期虚线 {previous[0].date} – {data.previousThrough.slice(0, 10)}
                </span>
              )}
              {!offset && (
                <span>
                  {interval === 'day' ? '今天' : '本' + unit}截至 {data.through.slice(11, 16)}{' '}
                  UTC，按相同进度对比
                </span>
              )}
              {interval === 'week' && <span>周一为每周起点</span>}
            </div>
            <div className={styles.insights}>
              <div>
                <span>
                  {unit}均{metric === 'totalTokens' ? 'Tokens' : metrics[metric]}
                </span>
                <strong>{format(total / current.length, metric, true)}</strong>
              </div>
              <div>
                <span>峰值{peak && total > 0 ? ' · ' + label(peak.date, interval) : ''}</span>
                <strong>{peak && total > 0 ? format(peak[metric], metric, true) : '—'}</strong>
              </div>
              <div>
                <span>每次请求成本</span>
                <strong>
                  {requests
                    ? format(sum(current, 'estimatedCostUsd') / requests, 'estimatedCostUsd')
                    : '—'}
                </strong>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Plot({
  current,
  previous,
  metric,
  line,
  interval,
  compare,
  live,
}: {
  current: UsagePoint[];
  previous: UsagePoint[];
  metric: Metric;
  line: boolean;
  interval: UsageInterval;
  compare: boolean;
  live: boolean;
}) {
  const id = useId();
  const [index, setIndex] = useState<number | null>(null);
  const count = current.length;
  const max = Math.max(...(compare ? [...current, ...previous] : current).map((p) => p[metric]));
  const top = scale(max, metric);
  const x = (i: number) => ((i + 0.5) * 100) / count;
  const height = (p: UsagePoint) => (p[metric] / top) * 100;
  const path = (points: UsagePoint[]) =>
    points.map((p, i) => (i ? 'L' : 'M') + x(i) + ',' + (100 - height(p))).join(' ');
  const selected = index == null ? null : current[index];
  return (
    <div className={styles.chart}>
      <div
        className={styles.plot}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setIndex(null);
        }}
        onBlur={() => setIndex(null)}
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <div key={tick} aria-hidden className={styles.grid} style={{ bottom: tick * 25 + '%' }}>
            <span>
              {tick === 0
                ? 0
                : (metric === 'estimatedCostUsd' ? '$' : '') + axis.format((top * tick) / 4)}
            </span>
          </div>
        ))}
        {!line &&
          current.map((point, i) => (
            <div
              key={point.date}
              className={styles.bar}
              data-live={live && i === count - 1}
              data-active={index === i}
              style={{ left: x(i) + '%', height: height(point) + '%', width: 58 / count + '%' }}
            />
          ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {line && (
            <>
              <defs>
                <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".24" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <path d={path(current) + ' V100 H' + x(0) + ' Z'} fill={'url(#' + id + ')'} />
              <path
                d={path(current)}
                vectorEffect="non-scaling-stroke"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </>
          )}
          {compare && (
            <path
              d={path(previous)}
              vectorEffect="non-scaling-stroke"
              fill="none"
              stroke="#bd6623"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          )}
        </svg>
        {current.map((p, i) => {
          const text =
            label(p.date, interval, true) + '，' + metrics[metric] + format(p[metric], metric);
          return (
            <button
              type="button"
              key={p.date}
              className={styles.column}
              style={{ width: 100 / count + '%', left: (i * 100) / count + '%' }}
              aria-label={text + (compare ? '，上期' + format(previous[i][metric], metric) : '')}
              onFocus={() => setIndex(i)}
              onPointerEnter={() => setIndex(i)}
              onClick={() => setIndex(i)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIndex(null);
              }}
            >
              {line && <i style={{ bottom: height(p) + '%' }} />}
              <span
                data-sparse={(i % 3 === 0 && i < count - 2) || i === count - 1 || count <= 5}
                data-medium={(i % 2 === 0 && i < count - 2) || i === count - 1 || count <= 5}
              >
                {label(p.date, interval)}
              </span>
            </button>
          );
        })}
        {!max && index == null && (
          <div className={styles.empty}>该时段暂无{metrics[metric]}数据</div>
        )}
        {selected && index != null && (
          <div
            className={styles.tooltip}
            style={{ left: 'clamp(66px, ' + x(index) + '%, 100% - 84px)' }}
          >
            <strong>{label(selected.date, interval, true)}</strong>
            <div>
              {format(selected.estimatedCostUsd, 'estimatedCostUsd')} ·{' '}
              {number.format(selected.requestCount)} 次
            </div>
            <div>{number.format(selected.totalTokens)} Tokens</div>
            {compare && <div>上期 {format(previous[index][metric], metric)}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
