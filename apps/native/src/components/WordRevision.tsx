import { useEffect, useRef, useState } from 'react';
import { changeRequest, paperPlan } from '../../../../lib/paper-plan';
import { inspectLesson, reviseProse } from '../data/teaching-paper';
import { storeLesson, type Snapshot } from './LessonDialog';

export function WordRevision({
  scope,
  source,
  quote,
  close,
  onSaved,
}: {
  scope: string;
  source: Snapshot;
  quote?: string;
  close: () => void;
  onSaved: (s: Snapshot) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<{ at: number; text: string }[]>([]);
  const [at, select] = useState(-1);
  const [instruction, ask] = useState('');
  const [proposal, propose] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    let live = true;
    void inspectLesson(source)
      .then((info) => {
        if (!live) return;
        const list = info.rows.flatMap((r, i) => (r.prose ? [{ at: i, text: r.text }] : []));
        setRows(list);
        const found = quote ? list.find((r) => r.text.includes(quote)) : undefined;
        select(found?.at ?? list[0]?.at ?? -1);
        if (!list.length) fail('没有可直接改写的普通文字段落。请在 Word 中编辑公式或图表。');
        else if (quote && !found) fail('选区包含公式或跨段，请重新选择普通文字段落。');
      })
      .catch(() => {
        if (live) fail('无法读取正文。');
      });
    return () => {
      live = false;
      controller.current?.abort();
      el.close();
    };
  }, [source, quote]);
  const row = rows.find((r) => r.at === at);
  async function run(save: boolean) {
    if (!row || busy) return;
    const { signal } = (controller.current = new AbortController());
    wait(true);
    fail('');
    try {
      if (save) {
        const edited = await reviseProse(source, at, row.text, proposal);
        signal.throwIfAborted();
        onSaved(await storeLesson(scope, source.record, edited));
      } else {
        const input = changeRequest.parse({
          instruction,
          selection: row.text,
          current: null,
          rewrite: true,
          previousText: proposal || undefined,
        });
        const { paperPlanner } = await import('../data/workspace-cloud');
        const result = paperPlan.parse(await paperPlanner(scope, signal)(input));
        signal.throwIfAborted();
        if (result.operation !== 'rewrite' || !result.text.trim() || /[\r\n\t$]/.test(result.text))
          throw Error('没有可直接采用的改写，请调整要求。');
        propose(result.text);
        ask('');
      }
    } catch (e) {
      if (!signal.aborted) fail(e instanceof Error ? e.message : '修改失败，已保留原文。');
    } finally {
      if (!signal.aborted) wait(false);
    }
  }
  return (
    <dialog
      className="wl-dialog"
      ref={ref}
      aria-label="讲义助手"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <strong>讲义助手 · 修改正文</strong>
        <button disabled={busy} onClick={close} aria-label="关闭">
          ×
        </button>
      </header>
      <div className="wl-form">
        <label>
          原文段落
          <select
            disabled={busy}
            value={at}
            onChange={(e) => {
              select(+e.target.value);
              propose('');
              fail('');
            }}
          >
            {rows.map((r) => (
              <option key={r.at} value={r.at}>
                第 {r.at + 1} 段　{r.text.slice(0, 42)}
              </option>
            ))}
          </select>
        </label>
        <div>{row?.text}</div>
        {proposal && (
          <label>
            建议稿
            <textarea
              rows={5}
              maxLength={3000}
              value={proposal}
              disabled={busy}
              onChange={(e) => propose(e.target.value)}
            />
          </label>
        )}
        <label>
          修改要求
          <textarea
            rows={3}
            value={instruction}
            maxLength={1200}
            disabled={busy}
            placeholder="保留原意，让这段话更容易理解"
            onChange={(e) => ask(e.target.value)}
          />
        </label>
        <small>平台 AI 只读取所选段落、修改要求和建议稿，生成时使用账号额度。</small>
        {error && <div role="alert">{error}</div>}
      </div>
      <footer>
        <button disabled={!row || busy || !instruction.trim()} onClick={() => void run(false)}>
          {busy ? '处理中…' : proposal ? '继续修改' : '生成建议'}
        </button>
        <button
          className="wl-primary"
          disabled={busy || !proposal.trim()}
          onClick={() => void run(true)}
        >
          应用到待发布稿
        </button>
      </footer>
    </dialog>
  );
}
