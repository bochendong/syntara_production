import { graph, values } from '../../data/teaching';
import { Diagram } from '../LessonBlock';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import {
  canAttach,
  evaluatePlot,
  runTrial,
  sequenceFrame,
  visualModel,
  type Concept,
  type Sequence,
  type Trial,
  type Plot,
} from './visual-models';
import './chat-visuals.css';

type Reporter = { report: (summary: string) => void };
const rounded = (v: number) => Number(v.toFixed(3));
const parameterName = {
  quadratic: 'y = ax² + bx + c',
  linear: 'y = ax + b',
  sine: 'y = a sin(bx) + c',
  normal: '正态分布 · 概率密度',
};
function FunctionPlot({ initial, report }: Reporter & { initial: Plot }) {
  const [plot, setPlot] = useState(initial);
  const [x, setX] = useState(0);
  const normal = plot.fn === 'normal';
  const extent = normal ? 10 : 5;
  const max = normal ? (plot.b < 0.5 ? 2.1 : 0.9) : 8;
  const min = normal ? 0 : -max;
  const px = (u: number) => 220 + (u * 184) / extent;
  const py = (v: number) => 14 + ((max - v) * 176) / (max - min);
  const y = evaluatePlot(plot, x);
  const g = graph('', plot);
  const [probe, move] = useState<{ x: number; h: number } | null>(null);
  const path = Array.from({ length: 401 }, (_, i) => {
    const u = extent * (i / 200 - 1);
    return rounded(px(u)) + ',' + rounded(py(evaluatePlot(plot, u)));
  }).join(' ');
  const labels: { key: 'a' | 'b' | 'c'; text: string }[] = [
    { key: 'a', text: normal ? 'μ' : 'a' },
    { key: 'b', text: normal ? 'σ' : 'b' },
  ];
  if (!normal && plot.fn !== 'linear') labels.push({ key: 'c', text: 'c' });
  function change(next: Plot, u: number) {
    setPlot(next);
    setX(u);
    report(
      parameterName[next.fn] +
        '，' +
        labels.map(({ key, text }) => text + '=' + next[key]).join('，') +
        '，x=' +
        u +
        '，y≈' +
        rounded(evaluatePlot(next, u)),
    );
  }
  return (
    <div className="cv-panel">
      <div className="cv-title">
        <strong>{parameterName[plot.fn]}</strong>
        <span>
          {!probe && (
            <>
              x = {x}　y ≈ {rounded(y)}
            </>
          )}
        </span>
      </div>
      <div className="cv-nav">
        <button
          type="button"
          aria-pressed={!!probe}
          onClick={() => move(probe ? null : { x: g.point, h: g.h })}
        >
          {probe ? '返回函数调参' : '比较切线与割线'}
        </button>
      </div>
      {probe ? (
        <Diagram
          g={g}
          x={probe.x}
          h={probe.h}
          update={(x, h) => {
            move({ x, h });
            report(values(g, x, h));
          }}
        />
      ) : (
        <>
          <svg
            className="cv-plot"
            viewBox="0 0 440 216"
            role="img"
            aria-label={parameterName[plot.fn] + '，当前横坐标 ' + x + '，纵坐标 ' + rounded(y)}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const u =
                ((((event.clientX - box.left - box.width / 2) * 440) / box.width) * extent) / 184;
              change(plot, Math.max(-extent, Math.min(extent, Math.round(u * 10) / 10)));
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
              const u = 36 + 46 * i,
                v = 14 + 22 * i;
              return (
                <g key={i}>
                  <path d={'M' + u + ' 14v176M36 ' + v + 'h368'} stroke="#e6ebf1" />
                  {i % 2 === 0 && (
                    <>
                      <text x={u} y={207} textAnchor="middle">
                        {((i - 4) * extent) / 4}
                      </text>
                      <text x={31} y={v + 4} textAnchor="end">
                        {rounded(max - ((max - min) * i) / 8)}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
            <path d={'M220 14v176M36 ' + py(0) + 'h368'} stroke="#a3b0c1" />
            <svg x="36" y="14" width="368" height="176" viewBox="36 14 368 176" overflow="hidden">
              <polyline
                points={path}
                stroke="#2266db"
                strokeWidth="2.7"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
            <path
              d={'M' + px(x) + ' ' + py(0) + 'V' + Math.min(190, Math.max(14, py(y)))}
              stroke="#078367"
              strokeDasharray="4 3"
            />
            {y <= max && y >= min && (
              <circle cx={px(x)} cy={py(y)} r="5" fill="#078367" stroke="#fff" strokeWidth="1.8" />
            )}
          </svg>
          {labels.map(({ key, text }) => (
            <label className="cv-range" key={key}>
              {text}
              <input
                type="range"
                aria-label={text}
                min={normal && key === 'b' ? 0.2 : -5}
                max={5}
                step={0.1}
                value={plot[key]}
                onChange={(e) => change({ ...plot, [key]: e.target.valueAsNumber }, x)}
              />
              <output>{plot[key]}</output>
            </label>
          ))}
          <label className="cv-range cv-probe">
            x
            <input
              type="range"
              aria-label="查看横坐标"
              min={-extent}
              max={extent}
              step={0.1}
              value={x}
              onChange={(e) => change(plot, e.target.valueAsNumber)}
            />
            <output>{x}</output>
          </label>
          {(y > max || y < min) && <small>当前点超出纵轴范围，坐标仍显示在图上方。</small>}
        </>
      )}
    </div>
  );
}

function Structure({ model, report }: Reporter & { model: Sequence }) {
  const [step, setStep] = useState(0);
  const { ops, mode } = model;
  const { items, result } = sequenceFrame(model, step);
  const stack = mode === 'stack';
  function go(next: number) {
    setStep(next);
    const frame = sequenceFrame(model, next);
    report(
      (stack ? '栈' : '队列') +
        '，初始 [' +
        model.values.join(', ') +
        ']，已执行 ' +
        (ops.slice(0, next).join(' → ') || '0 步') +
        '。' +
        frame.result +
        '，现有 [' +
        frame.items.map((v) => v.value).join(', ') +
        ']',
    );
  }
  return (
    <div className="cv-panel">
      <div className="cv-title">
        <strong>{stack ? '栈 · 后进先出' : '队列 · 先进先出'}</strong>
        <span>
          {step} / {ops.length} 步
        </span>
      </div>
      <div className="cv-box">
        <div className="cv-title">
          <span>{stack ? '栈底' : '队首'}</span>
          <span>{stack ? '栈顶' : '队尾'}</span>
        </div>
        <div className="cv-cells">
          {items.length ? (
            items.map((item, i) => (
              <span
                key={item.id}
                className={i === (stack ? items.length - 1 : 0) ? 'cv-current' : ''}
              >
                {item.value}
              </span>
            ))
          ) : (
            <small>空</small>
          )}
        </div>
        <div className="cv-line" key={step} role="status">
          <code>{ops[step - 1] || '初始'}</code> {result}
        </div>
      </div>
      <input
        type="range"
        aria-label="操作步骤"
        min={0}
        max={ops.length}
        value={step}
        onChange={(e) => go(e.target.valueAsNumber)}
      />
      <div className="cv-nav">
        <button type="button" onClick={() => go(step - 1)} disabled={!step}>
          <ChevronLeft size={16} /> 上一步
        </button>
        <button type="button" onClick={() => go(step + 1)} disabled={step === ops.length}>
          {step === ops.length ? '完成' : '下一步 · ' + ops[step]} <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

function Experiment({ initial, report }: Reporter & { initial: Trial }) {
  const coin = initial.mode === 'coin';
  const [p, setP] = useState(initial.p);
  const names = coin ? ['正面', '反面'] : ['1 点', '2 点', '3 点', '4 点', '5 点', '6 点'];
  const [counts, setCounts] = useState<number[]>(() => names.map(() => 0));
  const total = counts.reduce((sum, n) => sum + n, 0);
  function run(size: number) {
    const next = runTrial({ ...initial, p }, counts, size);
    setCounts(next);
    report(
      (coin ? '硬币，正面概率 ' + p : '公平六面骰子') +
        '，独立试验 ' +
        (total + size) +
        ' 次，' +
        next.map((n, i) => names[i] + ' ' + n + ' 次').join('，'),
    );
  }
  return (
    <div className="cv-panel">
      <div className="cv-title">
        <strong>{coin ? '抛硬币' : '掷骰子'}</strong>
        <span role="status">已模拟 {total.toLocaleString()} 次</span>
      </div>
      {coin && (
        <label className="cv-range">
          P
          <input
            type="range"
            aria-label="正面概率，调整后清空样本"
            min={0}
            max={1}
            step={0.01}
            value={p}
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              setP(v);
              setCounts([0, 0]);
              report('抛硬币，调整正面概率到 ' + v + '，已清空样本');
            }}
          />
          <output>{Math.round(p * 100)}%</output>
        </label>
      )}
      <div className="cv-box">
        <div className="cv-title">
          <span>结果</span>
          <span>频数 / 频率</span>
        </div>
        {names.map((name, i) => {
          const rate = total ? counts[i] / total : 0;
          const expected = coin ? (i === 0 ? p : 1 - p) : 1 / 6;
          return (
            <div className="cv-bars" key={name}>
              <span>{name}</span>
              <div>
                <span style={{ width: rate * 100 + '%' }} />
                <i style={{ left: expected * 100 + '%' }} />
              </div>
              <span>{counts[i]}</span>
              <strong>{total ? (100 * rate).toFixed(1) + '%' : '—'}</strong>
            </div>
          );
        })}
        <small>
          蓝条表示实际频率，绿线表示理论概率{coin ? '。调整正面概率将清空样本。' : '（每面 1/6）。'}
        </small>
      </div>
      <div className="cv-nav">
        {[1, 10, 1000].map((n) => (
          <button type="button" key={n} onClick={() => run(n)}>
            模拟 {n} 次
          </button>
        ))}
      </div>
    </div>
  );
}

function ConceptMap({ initial, report }: Reporter & { initial: Concept[] }) {
  const [nodes, setNodes] = useState(initial);
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<Concept | null>(null);
  const adding = Boolean(draft) && selected === nodes.length;
  const node = adding ? null : nodes[selected];
  function select(i: number) {
    setSelected(i);
    report('展开知识点「' + nodes[i].label + '」：' + nodes[i].detail);
  }
  function save() {
    if (!draft || !draft.label.trim() || !draft.detail.trim()) return;
    const next = nodes.slice();
    next[selected] = { ...draft, label: draft.label.trim(), detail: draft.detail.trim() };
    setNodes(next);
    setDraft(null);
    const where = draft.parent < 0 ? '根节点' : next[draft.parent].label + ' 的子节点';
    report(
      (adding ? '添加' : '修改') +
        '知识点「' +
        draft.label +
        '」，位置为' +
        where +
        '，说明：' +
        draft.detail,
    );
  }
  function branch(i: number) {
    const children = nodes.flatMap((n, j) => (n.parent === i ? [j] : []));
    return (
      <div className="cv-branch" key={i}>
        <button
          type="button"
          disabled={Boolean(draft)}
          aria-pressed={i === selected}
          onClick={() => select(i)}
        >
          {nodes[i].label}
        </button>
        {children.length > 0 && <div className="cv-children">{children.map(branch)}</div>}
      </div>
    );
  }
  return (
    <div className="cv-panel">
      <div className="cv-title">
        <strong>知识图谱</strong>
        <span>{nodes.length} 个知识点</span>
      </div>
      <div className="cv-map">
        <div>{branch(0)}</div>
        {draft ? (
          <div className="cv-box">
            <label>
              名称
              <input
                aria-label="知识点名称"
                maxLength={30}
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </label>
            {selected !== 0 && (
              <label>
                上级节点
                <select
                  value={draft.parent}
                  onChange={(e) => setDraft({ ...draft, parent: Number(e.target.value) })}
                >
                  {nodes.map((n, i) =>
                    adding || canAttach(nodes, selected, i) ? (
                      <option key={i} value={i}>
                        {n.label}
                      </option>
                    ) : null,
                  )}
                </select>
              </label>
            )}
            <label>
              说明
              <textarea
                rows={3}
                maxLength={300}
                value={draft.detail}
                onChange={(e) => setDraft({ ...draft, detail: e.target.value })}
              />
            </label>
            <div className="cv-nav">
              <button
                type="button"
                onClick={() => {
                  if (adding) setSelected(draft.parent);
                  setDraft(null);
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={!draft.label.trim() || !draft.detail.trim()}
                onClick={save}
              >
                完成
              </button>
            </div>
          </div>
        ) : (
          node && (
            <div className="cv-box" key={selected}>
              <div aria-live="polite">
                <strong>{node.label}</strong>
                <div className="cv-line">{node.detail}</div>
              </div>
              <div className="cv-nav">
                <button type="button" onClick={() => setDraft(node)}>
                  <Pencil size={14} />
                  编辑
                </button>
                {nodes.length < 10 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft({ label: '', detail: '', parent: selected });
                      setSelected(nodes.length);
                    }}
                  >
                    <Plus size={14} />
                    子节点
                  </button>
                )}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

export function ChatVisuals({
  kind,
  data,
  report,
}: Reporter & { kind: string; data: Record<string, unknown> }) {
  const model = visualModel(kind, data);
  if (!model) return <span role="status">这组参数无法显示，请让 Agent 重新生成。</span>;
  switch (model.kind) {
    case 'plot':
      return <FunctionPlot initial={model} report={report} />;
    case 'structure':
      return <Structure model={model} report={report} />;
    case 'experiment':
      return <Experiment initial={model} report={report} />;
    case 'map':
      return <ConceptMap initial={model.nodes} report={report} />;
  }
}
