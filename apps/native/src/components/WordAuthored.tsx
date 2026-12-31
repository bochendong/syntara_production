import { useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileCode2,
  ListPlus,
  Network,
  PenLine,
  SquareCheckBig,
  Trash2,
} from 'lucide-react';
import {
  questionType,
  withFields,
  type WordField,
  type WordFill,
} from '../../../../lib/word-question';
import { CodeBlock } from '../../../../lib/code';
import { WordMemory, newMemoryQuestion } from './WordMemory';

type AuthoredKind = Extract<WordFill['kind'], 'short_answer' | 'true_false' | 'code' | 'memory'>;
const referenceLimit = 16000;

export const authoredButtons = [
  { kind: 'true_false', title: '判断题', Icon: SquareCheckBig },
  { kind: 'short_answer', title: '简答题', Icon: PenLine },
  { kind: 'code', title: '代码题', Icon: FileCode2 },
  { kind: 'memory', title: '内存模型', Icon: Network },
] as const;

// Only the public prompt belongs in the Word body. Everything else goes
// through the document's question metadata and the regular save path.
export function newAuthored(kind: AuthoredKind): WordFill {
  if (kind === 'memory') return newMemoryQuestion();
  const points = kind === 'true_false' ? 1 : 5;
  return {
    kind,
    stem: '',
    after: '',
    points,
    fields: [{ id: '1', points, ...(kind === 'true_false' ? { statement: '' } : {}) }],
  };
}

type InlineProps = {
  q: WordFill;
  change: (q: WordFill) => void;
  reference: boolean;
  maxHeight?: number;
};

function withAnswer(q: WordFill, text: string) {
  return withFields(q, [{ ...q.fields[0], answer: text || undefined }]);
}

export function AuthoredTools({
  q,
  change,
  reference,
  edit,
  fixedPoints,
}: InlineProps & { fixedPoints?: boolean; edit: (solution: boolean, row?: number) => void }) {
  const truth = q.kind === 'true_false';
  const code = q.kind === 'code' || q.kind === 'memory';
  const points = q.fields[0].points;
  function add() {
    const used = new Set(q.fields.map(({ id }) => id));
    let next = (Math.max(...q.fields.map(({ id }) => Number(id))) % 999) + 1;
    while (used.has(String(next))) next = (next % 999) + 1;
    change(withFields(q, [...q.fields, { id: String(next), statement: '', points }]));
    edit(false, q.fields.length);
  }
  return (
    <div className="wr-commands">
      <div className="wr-stack wc-properties">
        <strong className="wr-row">{questionType(q)}</strong>
        {!fixedPoints && (
          <label className="wr-row">
            {truth ? '每项分值' : q.kind === 'memory' ? '每空分值' : '分值'}
            <input
              type="number"
              min={1}
              max={1000}
              key={q.stem}
              defaultValue={points}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  change(
                    withFields(
                      q,
                      q.fields.map((f) => ({ ...f, points: Number(e.target.value) })),
                    ),
                  );
              }}
              onBlur={(e) => {
                e.target.value = String(points);
              }}
            />
          </label>
        )}
      </div>
      {truth ? (
        <button type="button" onClick={add} disabled={q.fields.length >= 100}>
          <i>
            <ListPlus className="wib-icon" />
          </i>
          添加判断项
        </button>
      ) : (
        <>
          {code && (
            <button type="button" aria-pressed={!reference} onClick={() => edit(false)}>
              <i>
                <FileCode2 className="wib-icon" />
              </i>
              {q.kind === 'memory' ? '题目预览' : '初始代码'}
            </button>
          )}
          <button type="button" aria-pressed={reference} onClick={() => edit(code || !reference)}>
            <i>
              <CircleCheck className="wib-icon" />
            </i>
            参考答案
          </button>
        </>
      )}
    </div>
  );
}

function Statements({ q, change, maxHeight }: Omit<InlineProps, 'reference'>) {
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [starts, setStarts] = useState([0]);
  const total = q.fields.length;
  // A Word page can end before the last row, especially in older, shared-page
  // documents. Keep rows measurable so zoom and wrapping can change the breaks.
  useLayoutEffect(() => {
    const host = list.current;
    if (!host || !maxHeight) return;
    function fit() {
      const frame = getComputedStyle(host!.parentElement!);
      const limit = maxHeight! - parseFloat(frame.paddingTop) - parseFloat(frame.paddingBottom) - 2;
      const next = [0];
      let used = 0;
      Array.from(host!.children).forEach((el, i) => {
        const h = el.getBoundingClientRect().height;
        if (used > 0 && used + h > limit) {
          next.push(i);
          used = 0;
        }
        used += h;
      });
      setStarts((old) => (old.join() === next.join() ? old : next));
    }
    const observer = new ResizeObserver(fit);
    for (const el of host.children) observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, [total, maxHeight]);
  const group = starts.filter((start) => start <= Math.min(active, total - 1)).length - 1;
  const first = starts[group];
  const end = starts[group + 1] ?? total;
  function jump(index: number) {
    list.current?.children[index]?.querySelector('textarea')?.focus({ preventScroll: true });
  }
  function edit(field: WordField, patch: Partial<WordField>) {
    change(
      withFields(
        q,
        q.fields.map((f) => (f === field ? { ...f, ...patch } : f)),
      ),
    );
  }
  return (
    <>
      {starts.length > 1 && (
        <div className="wq-groups">
          <button
            type="button"
            aria-label="上一组判断项"
            disabled={!group}
            onClick={() => jump(starts[group - 1])}
          >
            <ChevronLeft size="1.2em" />
          </button>
          <span>
            {first + 1}
            {end > first + 1 && '–' + end} / {total}
          </span>
          <button
            type="button"
            aria-label="下一组判断项"
            disabled={end === total}
            onClick={() => jump(end)}
          >
            <ChevronRight size="1.2em" />
          </button>
        </div>
      )}
      <div className="wq-preview" ref={list}>
        {q.fields.map((field, index) => (
          <div
            className="wq-statement"
            key={field.id}
            data-outside={index < first || index >= end || undefined}
            onFocusCapture={() => setActive(index)}
          >
            <textarea
              rows={1}
              aria-label={'第 ' + (index + 1) + ' 项陈述'}
              placeholder="输入陈述"
              maxLength={1024}
              value={field.statement ?? ''}
              onChange={(e) => edit(field, { statement: e.target.value })}
            />
            {['True', 'False'].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={value === field.answer}
                aria-label={(field.statement || '第 ' + (index + 1) + ' 项') + ' · ' + value}
                onClick={() => edit(field, { answer: field.answer === value ? undefined : value })}
              >
                {value}
              </button>
            ))}
            {q.fields.length > 1 && (
              <button
                type="button"
                className="wq-remove"
                aria-label={'删除第 ' + (index + 1) + ' 项'}
                onClick={(e) => {
                  const row = e.currentTarget.parentElement!;
                  (row.nextElementSibling ?? row.previousElementSibling)
                    ?.querySelector('textarea')
                    ?.focus({ preventScroll: true });
                  change(
                    withFields(
                      q,
                      q.fields.filter((f) => f !== field),
                    ),
                  );
                }}
              >
                <Trash2 size="1em" />
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

// Opening an empty solution is a view operation. Only editing the starter
// creates a private answer. Clearing it must also leave the editor empty.
function InlineCode({ q, reference, change }: InlineProps) {
  const [tooLong, setTooLong] = useState(false);
  const [cleared, setCleared] = useState(false);
  const starter = q.starterCode ?? '';
  const answer = q.fields[0].answer ?? (cleared ? '' : starter);
  return (
    <>
      <CodeBlock
        locale="zh-CN"
        plain
        indentGuides
        value={reference ? answer : starter}
        placeholder={reference ? '输入参考代码' : '输入初始代码'}
        onChange={(text) => {
          setTooLong(text.length > referenceLimit);
          if (text.length > referenceLimit) return false;
          setCleared(!text);
          change(
            reference ? withAnswer(q, text === starter ? '' : text) : { ...q, starterCode: text },
          );
        }}
      />
      {tooLong && <span role="alert">代码超过 {referenceLimit} 个字符，未添加。</span>}
    </>
  );
}

export function AuthoredPreview({ q, reference, change, maxHeight }: InlineProps) {
  if (q.kind === 'memory')
    return <WordMemory key={q.stem} q={q} change={change} reference={reference} />;
  if (q.kind === 'true_false') return <Statements q={q} change={change} maxHeight={maxHeight} />;
  const answer = q.fields[0].answer ?? '';
  return (
    <div className="wq-preview">
      {q.kind === 'code' ? (
        <InlineCode
          key={reference ? 'answer' : 'starter'}
          q={q}
          reference={reference}
          change={change}
        />
      ) : (
        <textarea
          className="wq-written"
          aria-label="参考答案"
          maxLength={referenceLimit}
          placeholder={reference ? '输入参考答案' : ''}
          value={reference ? answer : ''}
          onChange={(e) => change(withAnswer(q, e.target.value))}
        />
      )}
    </div>
  );
}
