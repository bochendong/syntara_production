import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChartColumn, ChartLine, ChartPie, Plus, Trash2, X } from 'lucide-react';
import { chartData, type WordInsert, type ChartKind, type ChartRow } from './word-insert';
const names = { chart: '图表', table: '表格', image: '图片', link: '链接' };
export type InsertKind = keyof typeof names;
const chartTypes = [
  ['bar', '柱状图', ChartColumn],
  ['line', '折线图', ChartLine],
  ['pie', '饼图', ChartPie],
] as const;

function ChartFields({ onChange }: { onChange: (data: WordInsert | null) => void }) {
  const [kind, setKind] = useState<ChartKind>('bar');
  const [title, setTitle] = useState('每周练习题数');
  const [rows, setRows] = useState<ChartRow[]>(
    [12, 18, 15, 24].map((n, i) => ({ label: '第 ' + (i + 1) + ' 周', value: String(n) })),
  );
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const data = useMemo(() => chartData(rows, kind), [rows, kind]);

  useEffect(() => {
    let cancelled = false;
    onChange(null);
    setSrc('');
    setFailed(false);
    if (!data) return;
    import('./word-chart')
      .then(({ renderChart }) => {
        if (cancelled) return;
        const image = renderChart(document.createElement('canvas'), kind, title, data);
        const alt = [title, ...data.map((d) => d.name + ' ' + d.value)].join('，');
        setSrc(image);
        onChange({ kind: 'image', src: image, width: 480, height: 264, alt });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [data, kind, title, onChange]);
  function update(index: number, patch: Partial<ChartRow>) {
    setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  return (
    <>
      <div className="wi-choices">
        {chartTypes.map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="wi-preview wi-chart">
        {src ? (
          <img src={src} alt="图表预览" />
        ) : (
          <span role="status">
            {failed
              ? '图表生成失败，请重新打开'
              : data
                ? '正在生成预览…'
                : kind === 'pie'
                  ? '请填写分类和非负数值，至少一项大于零'
                  : '请填写每项的分类和数值'}
          </span>
        )}
      </div>
      <input
        aria-label="图表标题"
        placeholder="图表标题（可选）"
        maxLength={26}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="wi-data">
        <div>
          <span>分类</span>
          <span>数值</span>
        </div>
        {rows.map((row, i) => (
          <div key={i}>
            <input
              aria-label={'分类 ' + (i + 1)}
              maxLength={12}
              value={row.label}
              onChange={(e) => update(i, { label: e.target.value })}
            />
            <input
              aria-label={'数值 ' + (i + 1)}
              type="number"
              step="any"
              value={row.value}
              onChange={(e) => update(i, { value: e.target.value })}
            />
            <button
              type="button"
              aria-label={'删除第 ' + (i + 1) + ' 行'}
              disabled={rows.length <= 2}
              onClick={() => setRows(rows.filter((_, idx) => idx !== i))}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <div className="wi-note">
        <button
          type="button"
          disabled={rows.length >= 8}
          onClick={() => setRows([...rows, { label: '', value: '' }])}
        >
          <Plus />
          添加一行
        </button>
        以高清图片插入
      </div>
    </>
  );
}

export async function picture(file: File): Promise<WordInsert> {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error();
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = src;
  await image.decode();
  return {
    kind: 'image',
    src,
    alt: file.name,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

export default function WordInsertDialog({
  kind,
  selectedText,
  insert,
  close,
}: {
  kind: InsertKind;
  selectedText?: string;
  insert: (item: WordInsert) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [fit, setFit] = useState<'fitWindow' | 'fitContents' | 'fixedWidth'>('fixedWidth');
  const [chart, setChart] = useState<WordInsert | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      let item: WordInsert | null = null;
      if (kind === 'chart') item = chart;
      if (kind === 'link') {
        const href = String(fields.get('url')).trim();
        if (!/^https?:\/\//i.test(href))
          return setError('请填写以 https:// 或 http:// 开头的网址。');
        item = { kind: 'link', href, text: String(fields.get('label')).trim() || href };
      }
      if (kind === 'table')
        item = {
          kind: 'table',
          rows: Number(fields.get('rows')),
          columns: Number(fields.get('columns')),
          fit,
          widthCm: fit === 'fixedWidth' ? Number(fields.get('width')) || undefined : undefined,
        };
      if (kind === 'image') {
        try {
          item = await picture(fields.get('image') as File);
        } catch {
          return setError('请选择 10 MB 以内的 PNG 或 JPEG 图片。');
        }
      }
      if (!item) return;
      await insert(item);
      close();
    } catch {
      setError('无法在这里插入，请在正文中重新放置光标后再试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="word-insert"
      data-kind={kind}
      aria-labelledby={heading}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <header>
          <h3 id={heading}>插入{names[kind]}</h3>
          <button type="button" aria-label="关闭" disabled={busy} onClick={close}>
            <X />
          </button>
        </header>
        <fieldset disabled={busy}>
          {kind === 'chart' && <ChartFields onChange={setChart} />}
          {kind === 'link' && (
            <>
              <input
                type="url"
                name="url"
                aria-label="网址"
                maxLength={2048}
                placeholder="https://"
                required
              />
              <input
                name="label"
                defaultValue={selectedText}
                readOnly={!!selectedText}
                aria-label="显示文字"
                maxLength={200}
                placeholder="显示文字（可选）"
              />
            </>
          )}
          {kind === 'table' && (
            <div className="wt-size-dialog">
              <h4>表格尺寸</h4>
              <label>
                列数：
                <input name="columns" type="number" min={1} max={12} required defaultValue={5} />
              </label>
              <label>
                行数：
                <input name="rows" type="number" min={1} max={40} required defaultValue={2} />
              </label>
              <h4>“自动调整”操作</h4>
              <div>
                <label>
                  <input
                    type="radio"
                    name="fit"
                    checked={fit === 'fixedWidth'}
                    onChange={() => setFit('fixedWidth')}
                  />
                  固定列宽：
                </label>
                <input
                  aria-label="固定列宽（厘米）"
                  disabled={fit !== 'fixedWidth'}
                  name="width"
                  type="number"
                  placeholder="自动"
                  min="0.1"
                  max="55"
                  step="0.01"
                />
              </div>
              <label>
                <input
                  type="radio"
                  name="fit"
                  checked={fit === 'fitContents'}
                  onChange={() => setFit('fitContents')}
                />
                根据内容调整表格
              </label>
              <label>
                <input
                  type="radio"
                  name="fit"
                  checked={fit === 'fitWindow'}
                  onChange={() => setFit('fitWindow')}
                />
                根据窗口调整表格
              </label>
            </div>
          )}
          {kind === 'image' && (
            <input
              aria-label="选择图片"
              type="file"
              accept="image/png,image/jpeg"
              required
              name="image"
            />
          )}
          {error && <span role="alert">{error}</span>}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button
            type="submit"
            className="word-primary"
            disabled={busy || (kind === 'chart' && !chart)}
          >
            {busy ? '插入中…' : kind === 'table' ? '确定' : '插入'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
